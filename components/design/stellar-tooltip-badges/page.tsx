import React from 'react'
import GroupBadges from './group-names/group-badges'


const page = () => {

    const userProjects = [
        "Website Redesign",
        "Mobile App Development",
        "API Integration"
    ]

  return (
    <div className='w-full h-screen bg-black flex flex-col justify-center items-center' id="stellar-tooltip-badges">
      
        <GroupBadges 
        names={userProjects}
        maxVisible={2}
        tooltipTitle="Remaining Projects:"
        emptyText="No projects"
        />

    </div>
  )
}

export default page
